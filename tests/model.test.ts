import { readFile, writeFile } from 'node:fs/promises';
import * as ort from 'onnxruntime-web/wasm';
import { beforeAll, expect, it } from 'vitest';
import { loadFinder, type Finder } from '../src/detect/model';
import { findByRules } from '../src/detect/rules';
import { seal } from '../src/detect/seal';
import { NAMES, PLAIN, UNSEEN, UNSEEN_PLAIN } from './sentences';
import { EXAMPLE_ANSWER, EXAMPLE_TEXT } from '../src/example';

let finder: Finder;
beforeAll(async () => {
  ort.env.wasm.numThreads = 1;
  finder = await loadFinder(ort as never, async (f) => new Uint8Array(await readFile(new URL('../public/models/rampart/' + f, import.meta.url))));
}, 60000);

const run = async (text: string) => {
  const rules = findByRules(text);
  return seal(text, [...rules, ...(await finder.find(text, rules))]);
};
const pairs = async (t: string) => (await run(t)).details.map((d) => d.kind + ': ' + d.value);

it('covers the example, and the example answer uses only labels that exist', async () => {
  const s = await run(EXAMPLE_TEXT);
  if (process.env.SHOW) console.log(s.safe);
  const labels = s.details.map((d) => d.label);
  for (const m of EXAMPLE_ANSWER.matchAll(/\[(.+?)\]/g)) expect(labels).toContain(m[1]);
  expect(s.safe).toContain('3 December');
});

it('finds names without any hint around them', async () => {
  const cases: [string, string[]][] = [
    ['Yesterday Sophie Laurent met Peter Novak in Vienna to talk about the lease.', ['Sophie Laurent', 'Peter Novak']],
    ['Gestern hat Lukas Hoffmann den Vertrag mit Miriam Yılmaz unterschrieben.', ['Lukas Hoffmann', 'Miriam Yılmaz']],
    ['Hier, Camille Dubois a appelé le bureau.', ['Camille Dubois']],
    ['José Álvarez vive cerca de la oficina.', ['José Álvarez']],
  ];
  for (const [text, names] of cases) {
    const got = await pairs(text);
    if (process.env.SHOW) console.log(text, got);
    for (const n of names) expect(got).toContain('Person: ' + n);
  }
});

it('keeps plain text readable', async () => {
  for (const t of [
    'Write a function that sorts a list and explain its complexity.',
    'Explain the difference between TCP and UDP in simple words.',
    'Bitte fasse den folgenden Text in drei Sätzen zusammen.',
    'The meeting is on Monday at 10 and the budget is 4,500 euros.',
  ]) {
    const got = await pairs(t);
    if (process.env.SHOW) console.log(t, got);
    expect(got).toEqual([]);
  }
});

it('reads long texts as well as short ones', async () => {
  const s = await run('Yesterday Sophie Laurent met Peter Novak in Vienna to talk about the lease. She pays on time.\n\n'.repeat(12));
  expect(s.safe).not.toMatch(/Sophie|Laurent|Peter|Novak/);
}, 20000);

it('finds nearly all names in the test sentences, alone and in one long text', async () => {
  const report: string[] = [];
  const score = async (how: string, texts: string[], set = NAMES) => {
    const safe: string[] = [];
    for (const t of texts) safe.push((await run(t)).safe);
    const all = safe.join('\n'), names = set.flatMap(([, n]) => n);
    const missed = names.filter((n) => n.split(' ').some((w) => new RegExp('(?<!\\p{L})' + w + '(?!\\p{L})', 'u').test(all)));
    report.push(how + ': ' + (names.length - missed.length) + ' of ' + names.length + ' names hidden. Missed: ' + (missed.join(', ') || 'none'));
    return 1 - missed.length / names.length;
  };
  const alone = await score('one by one', NAMES.map(([t]) => t));
  const together = await score('as one text', [NAMES.map(([t]) => t).join(' ')]);
  const extra: string[] = [];
  for (const t of PLAIN) extra.push(...(await pairs(t)));
  report.push('plain sentences: ' + extra.length + ' words hidden for no reason in ' + PLAIN.length + ' sentences. ' + extra.join(', '));
  const unseen = await score('unseen, one by one', UNSEEN.map(([t]) => t), UNSEEN);
  const more: string[] = [];
  for (const t of UNSEEN_PLAIN) more.push(...(await pairs(t)));
  report.push('unseen plain sentences: ' + more.length + ' in ' + UNSEEN_PLAIN.length + '. ' + more.join(', '));
  if (process.env.REPORT) await writeFile(process.env.REPORT, report.join('\n'));
  expect(alone).toBeGreaterThan(0.9);
  expect(together).toBeGreaterThan(0.9);
  expect(unseen).toBeGreaterThan(0.85);
  expect(extra.length).toBeLessThanOrEqual(3);
}, 30000);
