import { GROUP_OF, type Group, type Kind, type Span } from './types';

/** One hidden value. The same value always gets the same label. */
export interface Detail { label: string; value: string; kind: Kind; group: Group; count: number }
export type Piece = { text: string; at: number } | { detail: Detail; at: number };

export interface Sealed { pieces: Piece[]; details: Detail[]; safe: string }

export interface Choices {
  /** values the user decided to leave visible */
  shown?: Set<string>;
  /** values the user hid by hand */
  added?: Map<string, Kind>;
  /** whole groups switched off */
  off?: Set<Group>;
}

const esc = (s: string) => s.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const words = (s: string) => s.split(/\s+/).filter(Boolean);
const RANK = { you: 3, rule: 2, model: 1 };

/** Keeps the most trusted span wherever two overlap. */
function settle(spans: Span[]): Span[] {
  const best = [...spans].sort((a, b) =>
    RANK[b.source] - RANK[a.source] || (b.end - b.start) - (a.end - a.start) || b.score - a.score);
  const kept: Span[] = [];
  for (const s of best) {
    const hit = kept.filter((k) => s.start < k.end && k.start < s.end);
    if (!hit.length) { kept.push({ ...s }); continue; }
    // a longer guess about the same person widens the span instead of losing
    if (hit.length === 1 && hit[0].kind === s.kind && s.kind === 'Person' && hit[0].source !== 'you') {
      const start = Math.min(s.start, hit[0].start), end = Math.max(s.end, hit[0].end);
      if (!kept.some((k) => k !== hit[0] && start < k.end && k.start < end)) { hit[0].start = start; hit[0].end = end; }
    }
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Remembers which label belongs to which value, so labels never move while you work on a text. */
export type Book = Map<string, Detail>;

export function seal(text: string, found: Span[], choices: Choices = {}, book: Book = new Map()): Sealed {
  const { shown = new Set<string>(), added = new Map<string, Kind>(), off = new Set<Group>() } = choices;
  const spans = settle(found);

  // once a value is known, hide it everywhere it appears
  const known = new Map<string, { kind: Kind; you: boolean }>();
  for (const s of spans) known.set(text.slice(s.start, s.end), { kind: s.kind, you: false });
  for (const [value, k] of [...known]) {
    if (k.kind === 'Person') for (const w of words(value)) if (w.length > 2 && /^\p{Lu}/u.test(w) && !known.has(w)) known.set(w, k);
  }
  for (const [value, kind] of added) known.set(value, { kind, you: true });
  const extra: Span[] = [];
  for (const [value, { kind, you }] of known) {
    if (value.length < 2 || (!you && value.length < 3)) continue;
    // a trailing "s" may be a genitive: "Kellers" keeps its s outside the cover
    const re = new RegExp('(?<![\\p{L}\\p{N}])' + esc(value) + '(?=s?(?![\\p{L}\\p{N}]))', 'gu');
    for (const m of text.matchAll(re)) extra.push({ start: m.index, end: m.index + value.length, kind, source: you ? 'you' : 'model', score: 0.5 });
  }

  const final = settle([...spans, ...extra]).filter((s) => {
    const value = text.slice(s.start, s.end);
    return added.has(value) || (!shown.has(value) && !off.has(GROUP_OF[s.kind]));
  });

  const labels = nameThem(text, final, book);
  const details = new Map<string, Detail>();
  const pieces: Piece[] = [];
  let at = 0, safe = '';
  for (const s of final) {
    if (s.start > at) { pieces.push({ text: text.slice(at, s.start), at }); safe += text.slice(at, s.start); }
    const value = text.slice(s.start, s.end);
    const key = s.kind + '\n' + value;
    let d = details.get(key);
    if (!d) details.set(key, (d = { label: labels.get(key)!, value, kind: s.kind, group: GROUP_OF[s.kind], count: 0 })), book.set(key, d);
    d.count++;
    pieces.push({ detail: d, at: s.start });
    safe += '[' + d.label + ']';
    at = s.end;
  }
  if (at < text.length) { pieces.push({ text: text.slice(at), at }); safe += text.slice(at); }
  return { pieces, details: [...details.values()], safe };
}

/** "Person 1", "Person 1 first name", "Email 2": short, and useful to the AI. */
function nameThem(text: string, spans: Span[], book: Book): Map<string, string> {
  const labels = new Map<string, string>();
  const used = new Set<string>();
  const next = new Map<Kind, number>();
  for (const [key, d] of book) {
    labels.set(key, d.label);
    used.add(d.label);
    next.set(d.kind, Math.max(next.get(d.kind) ?? 0, Number(/ (\d+)/.exec(d.label.slice(d.kind.length))?.[1] ?? 0)));
  }
  const people = [...new Set(spans.filter((s) => s.kind === 'Person').map((s) => text.slice(s.start, s.end)))];
  /** The longest name this one is part of: "Anna" belongs to "Anna Schmidt". */
  const whole = (v: string) =>
    people
      .filter((p) => p !== v && words(p).length > words(v).length && words(v).every((w) => words(p).includes(w)))
      .sort((a, b) => words(b).length - words(a).length)[0] ?? v;
  /** Is "Person 1" already written in the text? Then the answer could not tell the two apart. */
  const taken = (label: string) => new RegExp('(?<![\\p{L}\\p{N}])' + label.replace(' ', '[\\s_]+') + '(?![\\p{L}\\p{N}])', 'iu').test(text);
  const number = (kind: Kind) => {
    let n = next.get(kind) ?? 0;
    do n++; while (taken(kind + ' ' + n));
    next.set(kind, n);
    return kind + ' ' + n;
  };

  for (const s of spans) {
    const value = text.slice(s.start, s.end), key = s.kind + '\n' + value;
    if (labels.has(key)) continue;
    if (s.kind !== 'Person') { labels.set(key, number(s.kind)); continue; }
    const base = whole(value), baseKey = 'Person\n' + base;
    if (!labels.has(baseKey)) { const l = number('Person'); labels.set(baseKey, l); used.add(l); }
    if (base === value) continue;
    const parts = words(base), mine = words(value);
    const role = mine[mine.length - 1] === parts[parts.length - 1] ? 'last name' : mine[0] === parts[0] ? 'first name' : 'middle name';
    let label = labels.get(baseKey) + ' ' + role;
    for (let n = 2; used.has(label); n++) label = labels.get(baseKey) + ' ' + role + ' ' + n;
    used.add(label);
    labels.set(key, label);
  }
  return labels;
}

export type AnswerPiece = { text: string } | { detail: Detail };

/** Finds the labels in the AI's answer. Forgives lost brackets, other case and Markdown escapes. */
export function unseal(answer: string, details: Detail[]): { pieces: AnswerPiece[]; text: string; unknown: string[] } {
  const by = new Map(details.map((d) => [d.label.toLowerCase(), d]));
  const pieces: AnswerPiece[] = [];
  let at = 0, text = '';
  if (by.size) {
    const any = [...by.keys()].sort((a, b) => b.length - a.length).map((l) => esc(l).replace(/ /g, '[\\s_]+')).join('|');
    const re = new RegExp('\\\\?\\[\\s*(' + any + ')\\s*\\\\?\\]|(?<![\\p{L}\\p{N}])(' + any + ')(?![\\p{L}\\p{N}])', 'giu');
    for (const m of answer.matchAll(re)) {
      const d = by.get((m[1] ?? m[2]).toLowerCase().replace(/[\s_]+/g, ' '))!;
      if (m.index > at) { pieces.push({ text: answer.slice(at, m.index) }); text += answer.slice(at, m.index); }
      pieces.push({ detail: d });
      text += d.value;
      at = m.index + m[0].length;
    }
  }
  if (at < answer.length) { pieces.push({ text: answer.slice(at) }); text += answer.slice(at); }
  const kinds = Object.keys(GROUP_OF).join('|');
  const rest = pieces.map((p) => ('text' in p ? p.text : '\n')).join('');
  const unknown = [...new Set([...rest.matchAll(new RegExp('\\[(?:' + kinds + ') \\d+[^\\]]*\\]', 'gi'))].map((m) => m[0].replace('\\', '')))];
  return { pieces, text, unknown };
}
