/**
 * National ID numbers that carry a check digit or letter. The check keeps order numbers and
 * typos out, so these are found without a word such as "passport" in front of them.
 */
const num = (s: string) => s.replace(/\D/g, '');
const weigh = (d: string, weights: number[]) => weights.reduce((sum, w, i) => sum + w * Number(d[i]), 0);

/** Spain: DNI and NIE. The last letter is the number modulo 23. */
export function spanish(value: string): boolean {
  const m = /^(?:(\d{8})|([XYZ])(\d{7}))([A-Z])$/.exec(value.replace(/[ .-]/g, ''));
  return !!m && 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(m[1] ?? 'XYZ'.indexOf(m[2]) + m[3]) % 23] === m[4];
}

/** France: numéro de sécurité sociale, 13 digits and a key. Corsica writes 2A or 2B in the middle. */
export function french(value: string): boolean {
  const v = value.replace(/ /g, '').replace('2A', '19').replace('2B', '18');
  return /^\d{15}$/.test(v) && 97 - (Number(v.slice(0, 13)) % 97) === Number(v.slice(13));
}

/** Italy: codice fiscale. Letters and digits in odd places have values of their own. */
export function italian(value: string): boolean {
  const odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const c = value.charCodeAt(i), n = c < 58 ? c - 48 : c - 65;
    sum += i % 2 ? n : odd[n];
  }
  return sum % 26 === value.charCodeAt(15) - 65;
}

/** Brazil: CPF, with two check digits. */
export function brazilian(value: string): boolean {
  const d = num(value);
  const check = (n: number) => ((weigh(d, Array.from({ length: n }, (_, i) => n + 1 - i)) * 10) % 11) % 10 === Number(d[n]);
  return d.length === 11 && !/^(\d)\1+$/.test(d) && check(9) && check(10);
}

/** Switzerland: AHV number, checked like a barcode. */
export function swiss(value: string): boolean {
  const d = num(value);
  return d.length === 13 && weigh(d, [1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1]) % 10 === 0;
}

export const NATIONAL_IDS: [RegExp, (value: string) => boolean][] = [
  [/(?<![\w.-])(?:\d{2}\.?\d{3}\.?\d{3}|[XYZ][ -]?\d{7})[ -]?[A-Z](?!\w)/g, spanish],
  [/(?<![\w.])[12][ ]?\d{2}[ ]?\d{2}[ ]?(?:\d{2}|2[AB])[ ]?\d{3}[ ]?\d{3}[ ]?\d{2}(?!\w)/g, french],
  [/(?<!\w)[A-Z]{6}\d{2}[A-EHLMPR-T]\d{2}[A-Z]\d{3}[A-Z](?!\w)/g, italian],
  [/(?<![\w.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\w)/g, brazilian],
  [/(?<![\w.])756\.\d{4}\.\d{4}\.\d{2}(?!\w)/g, swiss],
  // the United Kingdom has no check digit, but its letters follow strict rules
  [/(?<!\w)(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][ ]?\d{2}[ ]?\d{2}[ ]?\d{2}[ ]?[A-D](?!\w)/g, () => true],
];
