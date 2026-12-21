import type { InferenceSession, Tensor } from 'onnxruntime-web';
import { Tokenizer, type Token } from './tokenizer';
import type { Kind, Span } from './types';

type Ort = { Tensor: new (type: 'int64', data: BigInt64Array, dims: number[]) => Tensor };

const KIND: Record<string, Kind> = {
  GIVEN_NAME: 'Person', SURNAME: 'Person', EMAIL: 'Email', PHONE: 'Phone', URL: 'Link',
  TAX_ID: 'ID', BANK_ACCOUNT: 'ID', ROUTING_NUMBER: 'ID', GOVERNMENT_ID: 'ID', PASSPORT: 'ID', DRIVERS_LICENSE: 'ID',
  BUILDING_NUMBER: 'Address', STREET_NAME: 'Address', SECONDARY_ADDRESS: 'Address',
  CITY: 'Place', STATE: 'Place', ZIP_CODE: 'Place',
};
/** Rules hide these before the model reads the text; it was trained on the same stand-ins. */
const STAND_IN: Partial<Record<Kind, string>> = {
  Email: '[EMAIL]', Link: '[URL]', 'IP address': '[IP_ADDRESS]', Card: '[CREDIT_CARD]',
};
/**
 * The model sees a name better or worse depending on how much text is around it,
 * so every text is read twice, in long parts and sentence by sentence.
 */
const LONG = 250, SHORT = 60;
/** Low on purpose: covering a word too many is one click to undo, a missed name is not. */
const SURE = 0.4;
/** The model cannot see capitals. Two capitalised words in a row need less proof, small letters need more. */
const SURE_PAIR = 0.08, SURE_SMALL = 0.8;

/** The name finder: a small language model that reads the words around a detail. */
export class Finder {
  constructor(
    private ort: Ort,
    private session: InferenceSession,
    private tokenizer: Tokenizer,
    private labels: string[],
  ) {}

  async find(text: string, rules: Span[]): Promise<Span[]> {
    // swap checked details for stand-ins and remember where every character came from
    let masked = '';
    const from: number[] = [], to: number[] = [];
    const copy = (a: number, b: number) => { for (; a < b; a++) { masked += text[a]; from.push(a); to.push(a + 1); } };
    let at = 0;
    for (const s of rules.filter((r) => STAND_IN[r.kind]).sort((a, b) => a.start - b.start)) {
      if (s.start < at) continue;
      copy(at, s.start);
      for (const c of STAND_IN[s.kind]!) { masked += c; from.push(s.start); to.push(s.end); }
      at = s.end;
    }
    copy(at, text.length);

    const spans: Span[] = [];
    const tokens = this.tokenizer.encode(masked);
    const known = new Map<string, Span[]>(); // repeated lines are read once
    for (const size of [LONG, SHORT]) {
      for (const part of this.windows(masked, tokens, size)) {
        const at = part[0].start, words = masked.slice(at, part[part.length - 1].end);
        let hits = known.get(words);
        if (!hits) {
          hits = (await this.read(masked, part)).map((s) => ({ ...s, start: s.start - at, end: s.end - at }));
          known.set(words, hits);
        }
        spans.push(...hits.map((s) => ({ ...s, start: s.start + at, end: s.end + at })));
      }
    }
    return spans.map((s) => ({ ...s, start: from[s.start], end: to[s.end - 1] }));
  }

  /** Cuts the text into parts that end where a line or sentence ends. Short parts are single sentences. */
  private *windows(text: string, tokens: Token[], size: number) {
    let a = 0;
    while (a < tokens.length) {
      if (size === SHORT) {
        let k = a + 1;
        for (; k < tokens.length && k < a + size; k++) {
          const gap = text.slice(tokens[k - 1].start, tokens[k].start);
          if (k > a + 5 && (/\n/.test(gap) || /^[.!?]\s/.test(gap))) break;
        }
        yield tokens.slice(a, k);
        a = k;
        continue;
      }
      let b = Math.min(a + size, tokens.length);
      if (b < tokens.length) {
        for (let k = b; k > a + size / 4; k--) {
          const gap = text.slice(tokens[k - 1].start, tokens[k].start);
          if (/\n/.test(gap) || /^[.!?]\s/.test(gap)) { b = k; break; }
        }
      }
      yield tokens.slice(a, b);
      a = b;
    }
  }

  private async read(text: string, tokens: Token[]): Promise<Span[]> {
    const n = tokens.length + 2;
    const ids = new BigInt64Array(n);
    ids[0] = BigInt(this.tokenizer.cls);
    tokens.forEach((t, i) => (ids[i + 1] = BigInt(t.id)));
    ids[n - 1] = BigInt(this.tokenizer.sep);
    const feeds: Record<string, Tensor> = {};
    const all: Record<string, BigInt64Array> = {
      input_ids: ids, attention_mask: new BigInt64Array(n).fill(1n), token_type_ids: new BigInt64Array(n),
    };
    for (const name of this.session.inputNames) feeds[name] = new this.ort.Tensor('int64', all[name], [1, n]);
    const result = await this.session.run(feeds);
    const logits = result[this.session.outputNames[0]].data as Float32Array;
    const L = this.labels.length;

    const out: Span[] = [];
    let prev = '';
    tokens.forEach((t, i) => {
      const row = logits.subarray((i + 1) * L, (i + 2) * L);
      // label 0 means "nothing personal"; the rest share what is left, so add them up:
      // a surname split between two name labels is still a name
      let best = 1, top = row[0], sum = 0;
      for (let k = 1; k < L; k++) { if (row[k] > row[best]) best = k; top = Math.max(top, row[k]); }
      for (let k = 0; k < L; k++) sum += Math.exp(row[k] - top);
      const score = 1 - Math.exp(row[0] - top) / sum;
      const guess = this.labels[best];
      const sure = KIND[guess.slice(2)] !== 'Person' ? SURE : pair(text, t.start) ? SURE_PAIR : small(text, t.start) ? SURE_SMALL : SURE;
      const label = score >= sure ? guess : 'O';
      const type = label.slice(2), kind = KIND[type];
      const last = out[out.length - 1];
      if (!kind) { prev = ''; return; }
      if (last && prev === type && label[0] === 'I') {
        last.end = t.end;
        last.score = Math.max(last.score, score);
      } else out.push({ start: t.start, end: t.end, kind, source: 'model', score });
      prev = type;
    });
    return tidy(text, out);
  }
}

const wordStart = (text: string, i: number) => { while (inWord(text[i - 1])) i--; return i; };
const small = (text: string, i: number) => /^\p{Ll}/u.test(text.slice(wordStart(text, i), i + 1));
const CAP = "\\p{Lu}[\\p{L}'’-]*\\p{Ll}", LINK = '[ ](?:(?:de|van|von|der|den|da|di|del|la|le|bin|al)[ ]){0,2}';
const CAP_NEXT = new RegExp('^' + CAP + LINK + '\\p{Lu}', 'u'), CAP_BEFORE = new RegExp('\\p{Lu}[\\p{L}\'’-]*' + LINK + '$', 'u');
const STARTS = /(?:^|[.!?:]["”»)]?\s+|\n\s*)$/;
/** Is this word one of two or more capitalised words, not counting the first word of a sentence? */
function pair(text: string, i: number): boolean {
  const at = wordStart(text, i), before = text.slice(Math.max(0, at - 60), at), rest = text.slice(at, at + 80);
  if (!/^\p{Lu}/u.test(rest) || STARTS.test(before)) return false;
  if (CAP_NEXT.test(rest)) return true;
  const m = CAP_BEFORE.exec(before);
  return !!m && !STARTS.test(before.slice(0, m.index));
}

const inWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/** Rounds spans up to whole words and joins neighbours, so "Anna" + "Schmidt" is one person. */
export function tidy(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const raw of spans) {
    const s = { ...raw };
    while (inWord(text[s.start]) && inWord(text[s.start - 1])) s.start--;
    while (inWord(text[s.end - 1]) && inWord(text[s.end])) s.end++;
    const last = out[out.length - 1];
    if (last && last.kind === s.kind) {
      const gap = text.slice(last.end, s.start);
      const near = s.kind === 'Person' ? /^(?:[ \t]?[-'’.]?[ \t]?)$/ : /^(?:[ \t]?[-,/.]?[ \t]?)$/;
      if (s.start <= last.end || near.test(gap)) {
        last.end = Math.max(last.end, s.end);
        last.score = Math.max(last.score, s.score);
        continue;
      }
    }
    out.push(s);
  }
  // people who type everything in lower case have names too, but next to "Peter" a small "gab" is no name
  const capitals = out.some((s) => s.kind === 'Person' && /^\p{Lu}/u.test(text.slice(s.start)));
  return out.filter((s) => {
    const v = text.slice(s.start, s.end);
    if (!/[\p{L}\p{N}]/u.test(v)) return false;
    if (s.kind === 'Person') return /\p{L}{2}/u.test(v) && (!capitals || /\p{Lu}/u.test(v));
    if (s.kind === 'ID') return v.replace(/\D/g, '').length >= 4;
    if (s.kind === 'Phone') return v.replace(/\D/g, '').length >= 6;
    if (s.kind === 'Address') return /\p{L}{3}/u.test(v);
    return v.length > 1;
  });
}

export async function loadFinder(
  ort: Ort & { InferenceSession: { create(model: Uint8Array): Promise<InferenceSession> } },
  read: (file: string) => Promise<Uint8Array>,
): Promise<Finder> {
  const text = async (f: string) => new TextDecoder().decode(await read(f));
  const [model, vocab, config] = await Promise.all([read('onnx/model_q4.onnx'), text('vocab.txt'), text('config.json')]);
  const map = JSON.parse(config).id2label as Record<string, string>;
  const labels = Object.keys(map).map((k) => map[k]);
  return new Finder(ort, await ort.InferenceSession.create(model), new Tokenizer(vocab), labels);
}
