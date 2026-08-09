#!/usr/bin/env node
// Create the durable research project and its standing policies over HTTP.
// This is setup, not sample data: the catalog already lives in knowledge/.
import { pathToFileURL } from 'node:url';

const surface = (process.env.OWP_URL ?? 'http://127.0.0.1:7117').replace(/\/$/, '');
const knowledge = new URL('../knowledge', import.meta.url).pathname;

async function call(verb: string, args: unknown) {
  const response = await fetch(`${surface}/v0/${verb}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-owp-client': 'research-init',
      ...(process.env.OWP_TOKEN ? { authorization: `Bearer ${process.env.OWP_TOKEN}` } : {}),
    },
    body: JSON.stringify(args),
  });
  const payload = await response.json() as any;
  if (!payload.ok) throw new Error(`${verb}: ${payload.error.code} ${payload.error.message}`);
  return payload.result;
}

export const RESEARCH_PROJECT = {
  key: 'RSCH', name: 'research desk',
  goal: 'Exhaustive reading that compounds: a shelf, not a folder of tabs.',
  knowledge_dir: knowledge,
  rank_tiebreak: { kind: 'link-number', type: 'catalog', field: 'coverage', direction: 'asc' },
  vocabulary: {
    link_types: ['catalog', 'sources', 'artifacts', 'references'],
    kinds: ['study', 'thread', 'brief', 'refresh', 'collation', 'admission'],
    policy_types: ['scope', 'method', 'credibility'],
    continuations: ['record-only', 'reframe', 'dig-deeper', 'drop-source'],
    triggers: ['embargo:'],
  },
};

export const RESEARCH_POLICIES = [
  { scope: 'RSCH', type: 'scope', text: 'No paywalled sources; primary sources for anything quantitative.' },
  { scope: 'RSCH', type: 'method', text: 'Any sizing states its denominator and year in the same sentence.' },
];

export async function main() {
  try {
    await call('project.create', RESEARCH_PROJECT);
  } catch (error) {
    if (/CONFLICT/.test((error as Error).message)) {
      console.log('RSCH already exists — leaving its project and policies unchanged');
      return;
    }
    throw error;
  }
  for (const policy of RESEARCH_POLICIES) await call('policy.set', policy);
  console.log(`RSCH initialized on ${surface}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
