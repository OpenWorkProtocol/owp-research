// The briefing room through its real delivery chain: brief server → HTTP
// surface. Operator verbs only — the same reading-room boundary as every
// other experience (an operator client is never a gateway).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { makeServer, Store, Surface } from './surface.ts';
import { makeBrief } from '../tools/brief.ts';
import { contradictionQuestion, detectContradictions, load, open } from '../src/catalog.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG = join(HERE, '..', 'knowledge', 'catalog');

test('e2e: the dossier serves, proxies operator verbs, and stays operator-only', async () => {
  const surface = new Surface(new Store(':memory:'));
  const surfaceServer = makeServer(surface);
  await new Promise<void>(r => surfaceServer.listen(0, r));
  const surfaceUrl = `http://127.0.0.1:${(surfaceServer.address() as AddressInfo).port}`;
  const brief = makeBrief(surfaceUrl);
  await new Promise<void>(r => brief.listen(0, r));
  const briefUrl = `http://127.0.0.1:${(brief.address() as AddressInfo).port}`;
  const post = (base: string, verb: string, args: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/v0/${verb}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(args ?? {}) })
      .then(async r => { const p = await r.json() as any; if (!p.ok) throw new Error(p.error.code); return p.result; });
  try {
    const page = await fetch(`${briefUrl}/`);
    assert.match(await page.text(), /briefing room/);

    const csrf = await fetch(`${briefUrl}/v0/project.create`, {
      method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}',
    });
    assert.equal(csrf.status, 400, 'a form-compatible cross-origin request never reaches the operator token');
    assert.equal(((await csrf.json()) as any).error.code, 'VALIDATION');

    await post(briefUrl, 'project.create', {
      key: 'RES', name: 'research', goal: 'g',
      rank_tiebreak: { kind: 'link-number', type: 'catalog', field: 'coverage', direction: 'asc' },
      vocabulary: { link_types: ['catalog', 'sources'], continuations: ['reframe', 'dig-deeper', 'drop-source'] },
    });
    const sid = (await post(surfaceUrl, 'session.register', { tool: 'claude-code', host: 'e2e', project: 'RES' })).id;
    const { ref } = await post(surfaceUrl, 'work.create', { item: { title: 'Study', intent: 'i.', kind: 'study',
      links: { catalog: [{ shelf: 'market-landscape', entries: 19, read: 10, unread: 9, coverage: 52.6, thinnest: 'pricing' }] } },
      dispatch: true }, { 'x-owp-session': sid });
    await post(surfaceUrl, 'work.claim', { ref }, { 'x-owp-session': sid });
    // The reader steers through the brief; the study answers directly.
    const q = await post(briefUrl, 'event.append', { ref, kind: 'question', body: { prompt: 'EU in scope?' } });
    await post(surfaceUrl, 'event.append', { ref, kind: 'answer', body: { question: q.seq, choice: 'other', text: 'yes — same corpus' } }, { 'x-owp-session': sid });
    assert.equal((await post(briefUrl, 'work.view', { ref })).open_questions.length, 0);

    // The dossier's colophon reads §9 through the same proxy — the operator can
    // see what protocol, what surface, and in whose vocabulary it is set.
    const describe = await post(briefUrl, 'surface.describe', {});
    assert.equal(describe.protocol.version, '1.0-rc2');
    assert.equal(describe.projects[0].rank_tiebreak.field, 'coverage');
    assert.ok(describe.projects[0].vocabulary.continuations.includes('drop-source'));

    // A real catalog contradiction crosses the wire intact: the collation the
    // dossier renders is the question body, unaltered, evidence envelopes and
    // verbatim quotes included (§3, §12.1).
    const cat = load(CATALOG);
    const body = contradictionQuestion(cat, open(detectContradictions(cat))[0]);
    const cq = await post(surfaceUrl, 'event.append', { ref, kind: 'question', body }, { 'x-owp-session': sid });
    const back = (await post(briefUrl, 'work.view', { ref })).open_questions.find((o: any) => o.seq === cq.seq);
    assert.equal(back.body.options[0].evidence[0].quote, body.options[0].evidence[0].quote);
    assert.equal(back.body.options[0].evidence[0].catalog_id, body.options[0].evidence[0].catalog_id);
    assert.equal(back.body.options[2].evidence.length, 0);

    // Not a gateway: session verbs through the brief fail.
    await assert.rejects(() => post(briefUrl, 'work.next', {}), /SESSION_REQUIRED/);
  } finally {
    brief.close(); surfaceServer.close();
  }
});

test('the dossier renders the corpus-scale instruments without becoming a dashboard', () => {
  const html = readFileSync(join(HERE, '..', 'ui', 'index.html'), 'utf8');
  // The four instruments this world added, all typographic.
  for (const marker of ['standfirst', 'reading gauge', 'collation', 'colophon']) assert.match(html, new RegExp(marker, 'i'));
  // A collation is chosen by the SHAPE of the evidence, not by a flag on the
  // question: any surface's contradiction renders here, and any other question
  // still renders as options (§19 must-ignore/must-preserve, on screen).
  assert.match(html, /isCollation/);
  assert.match(html, /e\.catalog_id/);
  // Still the dossier: one scroll, serif, no cards and no tabs.
  assert.doesNotMatch(html, /class="card|role="tab|<nav/);
  assert.match(html, /--serif/);
});

// The dossier is a product, and these are its product promises. They are
// asserted the only honest way: by running the page's own script against a real
// surface and reading what it puts on the sheet.
test('the brief answers the three questions, and never asks the reader their own question', async () => {
  const surface = new Surface(new Store(':memory:'));
  const server = makeServer(surface);
  await new Promise<void>(r => server.listen(0, r));
  const brief = makeBrief(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  await new Promise<void>(r => brief.listen(0, r));
  const base = `http://127.0.0.1:${(brief.address() as AddressInfo).port}`;
  const op = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'operator' }) as any;
  const as = (s: string) => (verb: string, args: unknown = {}) => surface.call(verb, args, { session: s }) as any;
  try {
    op('project.create', { key: 'RES', name: 'research', goal: 'A shelf, not a folder of tabs.' });
    op('policy.set', { scope: 'RES', type: 'scope', text: 'No paywalled sources.' });
    const s = op('session.register', { tool: 'claude-code', host: 'e2e', project: 'RES' }).id as string;
    const { ref } = as(s)('work.create', {
      item: { title: 'Market landscape', intent: 'Defensible numbers.', kind: 'study',
        links: { catalog: [{ shelf: 'market-landscape', entries: 19, read: 10, unread: 9, coverage: 52.6, thinnest: 'pricing' }] } },
      dispatch: true,
    });
    as(s)('work.claim', { ref });
    // A fork the study put to the reader…
    const fork = as(s)('event.append', { ref, kind: 'question', body: {
      prompt: 'Two credible framings conflict.',
      options: [{ id: 'A', label: 'Narrow: tooling only', evidence: [{ claim: 'comparable to the analyst numbers' }] },
                { id: 'B', label: 'Broad: incl. services', evidence: [] }] } });
    // …one already decided, which must stay traceable in the study's own words…
    const settled = as(s)('event.append', { ref, kind: 'question', body: {
      prompt: 'Which denominator?',
      options: [{ id: 'A', label: 'FY2024, tooling only', evidence: [{ claim: 'the filing states it' }] }] } });
    op('answer', { ref, question: settled.seq, choice: 'A' });
    // …and a question the READER put to the study, which is the other direction
    // of §12.6 and must never come back as something for them to answer.
    op('event.append', { ref, kind: 'question', body: { prompt: 'Does this need a EUR line?' } });

    const sheet = await renderSheet(base);

    // 1. Where does this stand, what is contested, what have we NOT covered.
    const words = sheet.standfirst.replace(/<[^>]+>/g, '');
    assert.match(words, /1 decision waits on you/);
    assert.match(words, /1 study is reading/);
    assert.match(words, /Least covered: market-landscape — 9 sources still unread of 19/);
    // The standing rules are front matter, stated once.
    assert.match(sheet.standing, /No paywalled sources/);

    // 2. The fork is on the page, with what happens if they do nothing.
    assert.match(sheet.main, /Two credible framings conflict/);
    assert.match(sheet.main, /still reading everything this answer does not touch/);
    assert.ok(sheet.main.includes(`data-q="${fork.seq}"`), 'the fork carries the question it answers');
    // An option with an honestly empty evidence array says so rather than
    // rendering as an option with nothing under it (§12.1).
    assert.match(sheet.main, /No evidence offered for this one/);

    // 3. A decision of record carries the option's own words, not "choice A".
    assert.match(sheet.main, /decided<\/b>FY2024, tooling only/);

    // 4. The reader's own question is marginalia awaiting the study — never a fork.
    assert.match(sheet.main, /asked: Does this need a EUR line\?/);
    assert.match(sheet.main, /the study has not answered yet/);
    assert.equal(sheet.main.match(/class="fork"/g)?.length, 1);
  } finally {
    brief.close(); server.close();
  }
});

test('a silent surface is reported as silent, never as an empty desk', async () => {
  const sheet = await renderSheet('http://127.0.0.1:1');   // nothing listens here
  assert.match(sheet.main, /cannot reach its surface/);
  assert.doesNotMatch(sheet.main, /desk is clear/);
  assert.match(sheet.stamp, /unreachable/);
});

// Mount the page's own script against a surface and return what it painted.
// A DOM shim thin enough to be obviously honest: the script gets nothing but
// the elements it writes into and a fetch pointed at the brief.
async function renderSheet(base: string) {
  const html = readFileSync(join(HERE, '..', 'ui', 'index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  const els: Record<string, any> = {};
  for (const id of ['stamp-right', 'epigraph', 'standfirst', 'banner', 'contents', 'standing', 'main', 'colophon', 'flash']) {
    els[id] = { innerHTML: '', textContent: '', className: '', title: '', style: {}, contains: () => false };
  }
  const ctx = vm.createContext({
    document: {
      querySelector: (sel: string) => els[sel.replace('#', '')] ?? null,
      querySelectorAll: () => [], addEventListener: () => {}, getSelection: () => null, hidden: false,
    },
    console, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0,
    Date, Math, JSON, Object, Array, Number, String, Boolean, Promise, Error, Map, Set,
    fetch: (p: string, init: RequestInit) => fetch(base + p, init),
  });
  vm.runInContext(script, ctx);
  for (let i = 0; i < 60 && !els.main.innerHTML.replace(/Reading the desk…/, ''); i++) {
    await new Promise(r => setTimeout(r, 25));
  }
  return { stamp: els['stamp-right'].textContent, standfirst: els.standfirst.innerHTML,
    standing: els.standing.innerHTML, contents: els.contents.innerHTML,
    main: els.main.innerHTML, colophon: els.colophon.innerHTML };
}
