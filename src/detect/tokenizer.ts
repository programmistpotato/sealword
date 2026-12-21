/** One word piece with the place it came from in the text. */
export interface Token { id: number; start: number; end: number }

/**
 * BERT "uncased" WordPiece. Every token keeps its position in the original
 * text, so a found name can be covered exactly, accents and all.
 */
export class Tokenizer {
  private vocab = new Map<string, number>();
  readonly cls: number;
  readonly sep: number;
  private unk: number;

  constructor(vocabTxt: string) {
    vocabTxt.split(/\r?\n/).forEach((w, i) => { if (w) this.vocab.set(w, i); });
    this.cls = this.vocab.get('[CLS]')!;
    this.sep = this.vocab.get('[SEP]')!;
    this.unk = this.vocab.get('[UNK]')!;
  }

  encode(text: string): Token[] {
    const out: Token[] = [];
    let word: { c: string; s: number; e: number }[] = [];
    const flush = () => { if (word.length) { this.pieces(word, out); word = []; } };
    let i = 0;
    for (const ch of text) {
      const s = i, e = (i += ch.length);
      if (/\s/u.test(ch)) { flush(); continue; }
      if (/[\p{Cc}\p{Cf}]/u.test(ch)) continue;
      // $, +, <, =, >, ^, |, ~ and the backtick are symbols in Unicode, but punctuation for BERT
      const single = /[\p{P}$+<=>^\x60|~]|\p{Script=Han}/u.test(ch);
      if (single) { flush(); word.push({ c: ch, s, e }); flush(); continue; }
      for (const c of ch.toLowerCase().normalize('NFKD')) if (!/\p{Mn}/u.test(c)) word.push({ c, s, e });
    }
    flush();
    return out;
  }

  private pieces(word: { c: string; s: number; e: number }[], out: Token[]) {
    const from = word[0].s, to = word[word.length - 1].e;
    if (word.length > 100) { out.push({ id: this.unk, start: from, end: to }); return; }
    const found: Token[] = [];
    let a = 0;
    while (a < word.length) {
      let b = word.length, id: number | undefined;
      for (; b > a; b--) {
        const piece = (a ? '##' : '') + word.slice(a, b).map((x) => x.c).join('');
        if ((id = this.vocab.get(piece)) !== undefined) break;
      }
      if (id === undefined) { out.push({ id: this.unk, start: from, end: to }); return; }
      found.push({ id, start: word[a].s, end: word[b - 1].e });
      a = b;
    }
    out.push(...found);
  }
}
